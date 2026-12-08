import fs from 'node:fs';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ApplicationForm } from '../../rules/application.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { TEST_LINK } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Application } from './Application.tsx';

/** A small form of the test world's own: two classes, two placement questions, a themed forum option. Nothing here names an instance. */
const form: ApplicationForm = {
  title: 'TEST LEAGUE',
  subtitle: 'ENTRY FORM',
  sections: [
    {
      title: 'GENERAL',
      questions: [
        { kind: 'email', key: 'email', text: 'Login email', hint: 'Your code is sent here.' },
        { kind: 'name', key: 'name', text: 'Main name' },
        { kind: 'pronouns', key: 'pronouns', text: 'Main pronouns' },
        { kind: 'profileField', key: 'bio', field: 'bio', text: 'Describe your main', hint: 'Shown on its profile.' },
        { kind: 'checks', key: 'forums', text: 'Which forums?', options: [{ text: 'Fan Forum', theme: 'sepia' }, 'Old Forum'], other: 'Other' },
      ],
    },
    { title: 'APTITUDE', questions: [{ kind: 'scale', key: 'value', text: 'How much?', low: 'none', high: 'lots' }] },
    {
      title: 'PLACEMENT',
      questions: [
        { kind: 'choice', key: 'one', text: 'Question one', options: [{ text: 'Calmly', weights: { face: 2 } }, { text: 'Loudly', weights: { heel: 2 } }] },
        { kind: 'choice', key: 'two', text: 'Question two', options: [{ text: 'Politely', weights: { face: 2 } }, { text: 'Rudely', weights: { heel: 2 } }] },
      ],
    },
    { title: 'WAIVER', questions: [{ kind: 'waiver', key: 'waiver', text: 'I certify it all.' }] },
  ],
  placement: {
    section: 'PLACEMENT',
    lines: ['Reading…', 'Weighing…', 'Done.'],
    tiePoints: () => ({}),
    dialog: {
      title: 'Your placement',
      sentence: (c) => `The analysis placed you as ${c}.`,
      keep: (c) => `Keep ${c}`,
      choose: (c) => `Choose ${c}`,
      turnLater: 'You can Turn later.',
    },
  },
  lede: 'Fill it in.',
};

const PROFILE_FIELDS = [{ key: 'bio', label: 'Bio', max: 500, modelReads: true }];

/* The page measures how long it has been open from the sheet's own mount: `shown` marks it up at 0 and lets nine seconds pass before the player does anything. */
let pageClock = 0;
beforeEach(() => {
  localStorage.clear();
  pageClock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => pageClock);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

function open(mode: 'open' | 'invite' | 'closed' = 'open', path = '/register') {
  const fake = buildWorld({ registrationMode: mode, profileFields: PROFILE_FIELDS });
  fake.seed.account('known', { email: 'known@example.test' });
  const rendered = renderIn(fake, <Application />, { path, application: form, settings: { registrationMode: mode, profileFields: PROFILE_FIELDS } });
  return rendered;
}

/** The sheet is up (the session was read first), and nine seconds pass on it: the bot check's minimum is five. */
async function shown() {
  const email = await screen.findByLabelText('Login email');
  pageClock = 9000;
  return email;
}

const setup = () => userEvent.setup({ advanceTimers: (ms) => void vi.advanceTimersByTime(ms) });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/* The fake clock fakes performance.now too, so the page's own clock is put back over it. */
const clock = () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.spyOn(performance, 'now').mockImplementation(() => pageClock);
};
const radio = (name: string) => screen.getByRole('radio', { name });

/** Answers both placement questions as given (A or B each). */
async function answer(user: ReturnType<typeof setup>, one: string, two: string) {
  await user.click(radio(one));
  await user.click(radio(two));
}
const dialog = () => screen.queryByRole('dialog', { name: 'Your placement' });

describe('the application page', () => {
  test('in closed mode it says registration is closed, offers Sign in and shows no form', async () => {
    open('closed');
    expect(await screen.findByText(/registration is closed/iu)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    expect(screen.queryByLabelText('Login email')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull();
  });

  test('an emailed link in the address is Register\'s own screen, and the sheet does not come back when the screen takes the link out of the address', async () => {
    const fake = buildWorld({ registrationMode: 'open', profileFields: PROFILE_FIELDS });
    await fake.requestCode('new@example.test', null, null);
    renderIn(fake, <Application />, { path: `/register#token_hash=${TEST_LINK}`, application: form });
    expect(await screen.findByText(/This link signs you in/u)).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(screen.queryByLabelText('Login email')).toBeNull();
  });

  test('a full form submits the application with exactly the kept fields, then asks for the code', async () => {
    clock();
    const { fake } = open();
    const user = setup();
    const send = vi.spyOn(fake, 'requestCode');
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await user.type(screen.getByLabelText('Describe your main'), 'A goomba who read one book.');
    await user.click(screen.getByRole('checkbox', { name: 'Old Forum' }));
    await user.click(within(screen.getByRole('group', { name: 'How much?' })).getByRole('radio', { name: '3' }));
    await answer(user, 'A) Calmly', 'B) Rudely');
    await wait(2500);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByLabelText('Code from the email')).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
    const [email, invite, next, conduct, application] = send.mock.calls[0]!;
    expect(email).toBe('new@example.test');
    expect(invite).toBeNull();
    expect(next).toBeNull();
    expect(conduct).toBe(1);
    /* A tie of Face and Heel falls to the class order; the key set is the whole of what leaves the browser. */
    expect(application).toEqual({
      name: 'Gloomba', class: 'face', pronouns: expect.objectContaining({ subject: expect.any(String) }),
      fields: { bio: 'A goomba who read one book.' }, trap: '', shownFor: 9000,
    });
    expect(JSON.stringify(send.mock.calls[0])).not.toMatch(/Old Forum|Calmly|Rudely|"value"/u);
  });

  test('the invite field is asked in invite mode, and its code goes with the request', async () => {
    clock();
    const { fake } = open('invite', '/register?invite=ab12cd34');
    const user = setup();
    const send = vi.spyOn(fake, 'requestCode');
    expect(await screen.findByLabelText('Invite')).toHaveValue('ab12cd34');
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2500);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    await screen.findByLabelText('Code from the email');
    expect(send.mock.calls[0]![1]).toBe('ab12cd34');
    expect(send.mock.calls[0]![4]).toEqual(expect.objectContaining({ fields: {} }));
  });

  test('the placement row is sealed until every placement question is answered; the dialog opens once, after the last answer, and not on a later change', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    expect(screen.queryByRole('button', { name: 'Review placement' })).toBeNull();
    await user.click(radio('A) Calmly'));
    await wait(5000);
    expect(dialog()).toBeNull();
    await user.click(radio('A) Politely'));
    await wait(2400);
    expect(dialog()).toBeNull();
    await wait(200);
    expect(dialog()).toBeInTheDocument();
    expect(within(dialog()!).getByText('The analysis placed you as Face.')).toBeInTheDocument();
    await user.click(within(dialog()!).getByRole('button', { name: 'Keep Face' }));
    expect(dialog()).toBeNull();
    /* A later change runs the shorter analysis, updates Placed on the row, and opens nothing. */
    await user.click(radio('B) Loudly'));
    await user.click(radio('B) Rudely'));
    await wait(1100);
    expect(dialog()).toBeNull();
    expect(screen.getByText(/Placed:/u).parentElement).toHaveTextContent('Placed: Heel');
    expect(screen.getByText(/Placed:/u).parentElement).toHaveTextContent('Your class: Heel');
  });

  test('the first analysis takes about two and a half seconds and the next about one', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2000);
    expect(screen.queryByRole('button', { name: 'Review placement' })).toBeNull();
    await wait(600);
    await user.click(within(dialog()!).getByRole('button', { name: 'Keep Face' }));
    await user.click(radio('B) Loudly'));
    await user.click(radio('B) Rudely'));
    await wait(700);
    expect(screen.getByText(/Placed:/u).parentElement).toHaveTextContent('Placed: Face');
    await wait(500);
    expect(screen.getByText(/Placed:/u).parentElement).toHaveTextContent('Placed: Heel');
  });

  test('an appealed class survives a re-run of the analysis', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(within(dialog()!).getByRole('radio', { name: 'Heel' }));
    expect(within(dialog()!).getByRole('button', { name: 'Choose Heel' })).toBeInTheDocument();
    await user.click(within(dialog()!).getByRole('button', { name: 'Choose Heel' }));
    const row = () => screen.getByText(/Placed:/u).parentElement!;
    expect(row()).toHaveTextContent('Placed: Face');
    expect(row()).toHaveTextContent('Your class: Heel');
    await user.click(radio('B) Rudely'));
    await user.click(radio('B) Loudly'));
    await wait(1100);
    expect(row()).toHaveTextContent('Placed: Heel');
    await user.click(radio('A) Calmly'));
    await user.click(radio('A) Politely'));
    await wait(1100);
    expect(row()).toHaveTextContent('Placed: Face');
    expect(row()).toHaveTextContent('Your class: Heel');
    await user.click(screen.getByRole('button', { name: 'Re-run analysis' }));
    await wait(1100);
    expect(row()).toHaveTextContent('Your class: Heel');
  });

  test('a class that follows the placement moves with it, and the placed card carries the Placed mark', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    await answer(user, 'B) Loudly', 'B) Rudely');
    await wait(2600);
    const heel = within(dialog()!).getByRole('radio', { name: 'Heel' });
    expect(heel).toBeChecked();
    expect(heel.closest('label')).toHaveTextContent('Placed');
    expect(heel).toHaveAccessibleDescription(/Placed/u);
    expect(within(dialog()!).getByRole('radio', { name: 'Face' }).closest('label')).not.toHaveTextContent('Placed');
  });

  test('Escape keeps the selection as it stands and returns focus to Review placement', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(within(dialog()!).getByRole('radio', { name: 'Heel' }));
    await user.keyboard('{Escape}');
    expect(dialog()).toBeNull();
    expect(screen.getByText(/Your class:/u).parentElement).toHaveTextContent('Your class: Heel');
    expect(screen.getByRole('button', { name: 'Review placement' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Review placement' }));
    expect(within(dialog()!).getByRole('radio', { name: 'Heel' })).toBeChecked();
  });

  test('each analysis line is announced in a polite live region, and the bar is there under reduced motion', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    const live = screen.getByRole('status', { name: 'Placement analysis' });
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('');
    await answer(user, 'A) Calmly', 'A) Politely');
    expect(live).toHaveTextContent('Reading…');
    await wait(1300);
    expect(live).toHaveTextContent('Weighing…');
    await wait(1300);
    expect(live).toHaveTextContent('Done.');
    const bar = document.querySelector<HTMLElement>('[data-kb-progress] > i')!;
    expect(bar.style.width).toBe('100%');
  });

  test('a missing waiver is refused by name, the box is marked and focused, and nothing is sent', async () => {
    clock();
    const { fake } = open();
    const user = setup();
    const send = vi.spyOn(fake, 'requestCode');
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the waiver box; then send your application.');
    const box = screen.getByRole('checkbox', { name: /I certify it all/u });
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
  });

  test.each([
    ['an email', async () => {}, 'Login email', 'Enter the email address your code is sent to.'],
    ['a name', async (u: ReturnType<typeof setup>) => { await u.type(screen.getByLabelText('Login email'), 'a@b.test'); }, 'Main name', 'Enter a name for your main character.'],
  ])('a submission with no %s is refused, naming the field', async (_, fill, field, words) => {
    const { fake } = open();
    const user = userEvent.setup();
    const send = vi.spyOn(fake, 'requestCode');
    await shown();
    await fill(user as never);
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(screen.getByLabelText(field)).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
  });

  test('a submission before the class is placed is refused, naming the placement', async () => {
    const { fake } = open();
    const user = userEvent.setup();
    const send = vi.spyOn(fake, 'requestCode');
    await user.type(await shown(), 'a@b.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Answer the placement questions to get a class; then send your application.');
    expect(send).not.toHaveBeenCalled();
  });

  test('a refusal from the server is said with its field named, and the form stays', async () => {
    clock();
    const { fake } = open();
    fake.seed.character(fake.seed.account('holder'), 'Gloomba', 'face');
    const user = setup();
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken.');
    expect(screen.getByLabelText('Main name')).toHaveFocus();
    expect(screen.getByLabelText('Main name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByLabelText('Code from the email')).toBeNull();
  });

  test('the honeypot is not in the accessibility tree, is out of the tab order, and is sent empty', async () => {
    open();
    await shown();
    const trap = document.querySelector<HTMLInputElement>('input[name="contact-ref"]')!;
    expect(trap).not.toBeNull();
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(trap.tabIndex).toBe(-1);
    expect(trap.value).toBe('');
    expect(screen.queryByRole('textbox', { name: /contact/iu })).toBeNull();
    expect(screen.getAllByRole('textbox').every((t) => t !== trap)).toBe(true);
  });

  test('a filled honeypot is sent as `trap`, and the field is not one a browser autofills', async () => {
    clock();
    const { fake } = open();
    const user = setup();
    const send = vi.spyOn(fake, 'requestCode');
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    const trap = document.querySelector<HTMLInputElement>('input[name="contact-ref"]')!;
    expect(trap).toHaveAttribute('autocomplete', 'off');
    fireEvent.change(trap, { target: { value: 'http://spam' } });
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    await screen.findByRole('alert');
    expect(send.mock.calls[0]![4]).toEqual(expect.objectContaining({ trap: 'http://spam' }));
  });

  test('the bar stops animating under reduced motion', () => {
    const css = fs.readFileSync('engine/ui/account/application.css', 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.kb-app-bar > i\s*\{\s*transition: none;/u);
  });

  test('Re-run analysis keeps focus while it runs and ignores a press; Review placement is ignored while it runs', async () => {
    clock();
    open();
    const user = setup();
    await shown();
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(within(dialog()!).getByRole('button', { name: 'Keep Face' }));
    const rerun = screen.getByRole('button', { name: 'Re-run analysis' });
    await user.click(rerun);
    expect(rerun).toHaveFocus();
    expect(rerun).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Review placement' }));
    expect(dialog()).toBeNull();
    await wait(1100);
    expect(rerun).not.toHaveAttribute('aria-disabled');
    await user.click(screen.getByRole('button', { name: 'Review placement' }));
    expect(dialog()).toBeInTheDocument();
  });

  test('a refusal that named a field goes when that field changes', async () => {
    open();
    const user = userEvent.setup();
    await shown();
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the email address');
    await user.type(screen.getByLabelText('Login email'), 'a');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('the fine print says what is kept: the email, the name, pronouns, class and description, and the theme only when one is set', async () => {
    const user = userEvent.setup();
    open();
    await shown();
    const print = () => screen.getByText(/Of the sheet/u).textContent;
    expect(print()).toContain('name, pronouns, class and description are kept, with your email');
    expect(print()).not.toContain('the theme');
    await user.click(screen.getByRole('checkbox', { name: 'Fan Forum' }));
    expect(print()).toContain('description, and the theme are kept');
    expect(print()).toContain('never leave this page');
  });

  test('checking a themed option sends the theme and no forum, and the fine print says so only while it is checked', async () => {
    clock();
    const { fake } = open();
    const user = setup();
    const send = vi.spyOn(fake, 'requestCode');
    const line = 'Your board will start on the Sepia theme. You can change it on the welcome page.';
    await user.type(await shown(), 'new@example.test');
    expect(screen.queryByText(line)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Fan Forum' }));
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Fan Forum' }));
    expect(screen.queryByText(line)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Old Forum' }));
    expect(screen.queryByText(line)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Fan Forum' }));
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    await screen.findByLabelText('Code from the email');
    expect(send.mock.calls[0]![4]).toEqual(expect.objectContaining({ theme: 'sepia' }));
    expect(JSON.stringify(send.mock.calls[0])).not.toMatch(/Fan Forum|Old Forum|forums/u);
  });

  test('"Use another address" on the code step returns to the sheet with its answers kept', async () => {
    clock();
    open();
    const user = setup();
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    await user.click(await screen.findByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText('Login email')).toHaveValue('new@example.test');
    expect(screen.getByLabelText('Main name')).toHaveValue('Gloomba');
    expect(screen.getByRole('checkbox', { name: /I certify it all/u })).toBeChecked();
    expect(screen.getByText(/Your class:/u).parentElement).toHaveTextContent('Your class: Face');
  });

  test('the code step signs the applicant in as Register does', async () => {
    clock();
    const { fake } = open();
    const user = setup();
    await user.type(await shown(), 'new@example.test');
    await user.type(screen.getByLabelText('Main name'), 'Gloomba');
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    await user.click(screen.getByRole('button', { name: /^Keep / }));
    await user.click(screen.getByRole('checkbox', { name: /I certify it all/u }));
    await user.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    await user.type(await screen.findByLabelText('Code from the email'), '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await vi.waitFor(async () => { expect((await fake.session()).account).not.toBeNull(); });
    expect(await fake.myApplication()).toEqual({ ok: true, value: null });
  });

  test('passes the accessibility check with the sheet, the dialog closed and open', async () => {
    clock();
    const { container } = open('invite');
    const user = setup();
    await shown();
    let found = await axeViolations(container);
    expect(found, describeViolations(found)).toEqual([]);
    await answer(user, 'A) Calmly', 'A) Politely');
    await wait(2600);
    found = await axeViolations(document.body);
    expect(found, describeViolations(found)).toEqual([]);
  });
});
