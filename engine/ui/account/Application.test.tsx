/**
 * What the laid test (web/src/App.application.acceptance.test.tsx) does not reach: the code's step and back, the analysis still running,
 * the server's refusals on their fields, the hand-offs to Register's own screen and the dark flag. Over the test world and its two-question
 * form, open registration unless a case says otherwise.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TEST_CODE, TEST_LINK, type Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { AccountDoor } from './Application.tsx';
import { askedFor, deviceStorage, noteAsked } from './asked.ts';
import { LinkHandProvider } from './LinkHand.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

const WAIT = { timeout: 4_000 };
const LIMIT = 30_000;

beforeEach(() => { localStorage.clear(); where.value = 'dev'; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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

async function fill() {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
  await userEvent.type(name(), 'Gloomba');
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

  test('a new code sends the same application again', async () => {
    const { fake } = open();
    const asked = vi.spyOn(fake, 'requestCode');
    await toCode();
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
    expect(asked.mock.calls[1]![5]).toEqual(asked.mock.calls[0]![5]);
    expect(asked.mock.calls[1]![0]).toBe('a@example.test');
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
    ['invite', 'that invite opens nothing', 'That invite opens nothing.', () => screen.getByRole('textbox', { name: 'Invite' }), 'invite'],
    ['class', 'that class is closed', 'That class is closed.', () => screen.getByRole('button', { name: 'Review placement' }), 'open'],
  ];
  for (const [field, error, said, of, mode] of CASES) {
    test(`on ${field}: said, focused, marked, and gone when the field changes`, async () => {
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

  test('pronouns with a fault take focus to the field at fault', async () => {
    open();
    await userEvent.type(await screen.findByRole('textbox', { name: 'Email' }), 'a@example.test');
    await userEvent.type(name(), 'Gloomba');
    await userEvent.click(screen.getByRole('radio', { name: /Custom/u }));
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
    /* No `next` where there is nowhere to go on to, and the field no player sees is sent empty. */
    expect(asked.mock.calls[0]![2]).toBeNull();
    expect(asked.mock.calls[0]![4]).toMatchObject({ website: '' });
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

describe('who gets Register\'s own screen', () => {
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
    const fake = buildWorld({ registrationMode: 'invite' });
    await fake.requestCode('new@example.test', null, null);
    await fake.verifyCode('new@example.test', TEST_CODE);
    open('invite', { fake });
    expect(await screen.findByRole('button', { name: 'Open the account' })).toBeInTheDocument();
    expect(application()).toBeNull();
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
    await fake.requestCode('new@example.test', null, null);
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

  test('dark, the screen of today', async () => {
    where.value = 'deployed';
    open();
    expect(await screen.findByRole('button', { name: 'Send a code' })).toBeInTheDocument();
    expect(application()).toBeNull();
  });
});
