/**
 * Acceptance for Task 4 of docs/plans/2026-12-30-short-application-plan.md: the Fighter Application on the screen.
 * `<App api={fake} />` at /register over the demo world, signed out, registration open unless a case says otherwise.
 * "Fills it in" is an email, the name Gloomba, he/him, the second option of each class question (which places Heel), the waiver and
 * both boxes, waiting for the dialog and pressing its button.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 3_000 };
/** A submit waits out the door's least time on the page before it goes. */
const SENT = { timeout: 8_000 };
const LIMIT = 30_000;
const EMAIL = 'fighter@example.test';
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };

/** The four class questions, by a part of each one's words, and the option "fills it in" takes. */
const QUESTIONS = [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu] as const;
const HEEL = [1, 1, 1, 1] as const;
/** Answers that place Face. */
const FACE = [0, 0, 0, 2] as const;
const LINES = ['Reviewing your answers…', 'Comparing them with each class…', 'Determining your placement…', 'Placement complete.'];
const LEDE = 'Complete every section. Your main character is created from this form when you first sign in.';
const RECEIVED = 'Your application has been received. A code is on its way to the address you gave. Enter it here to open your account.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');
const page = () => words(document.body);

async function world(mode: 'open' | 'invite' | 'closed' = 'open'): Promise<{ fake: Fake; demo: Demo; invite: string }> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: mode } });
  const demo = seedDemo(fake);
  const made = await fake.createInvite();
  if (!made.ok) throw new Error(made.error);
  await fake.signOut();
  return { fake, demo, invite: made.value.code };
}

/** Draws /register and waits for the form. */
async function open(fake: Fake, query = ''): Promise<void> {
  window.history.pushState(null, '', `/register${query}`);
  render(<App api={fake} />);
  await screen.findByRole('button', { name: 'Submit application' }, WAIT);
}

const submit = () => screen.getByRole('button', { name: 'Submit application' });
const email = () => screen.getByRole('textbox', { name: /Desired Login Email/u });
const nameField = () => screen.getByRole('textbox', { name: /Main Character Name/u });
const waiver = () => screen.getByRole('checkbox', { name: /I hereby certify/u });
const age = () => screen.getByRole('checkbox', { name: /I am 18 or older/u });
const conduct = () => screen.getByRole('checkbox', { name: /code of conduct/iu });
const group = (question: RegExp) => screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });
const option = (q: number, o: number) => within(group(QUESTIONS[q]!)).getAllByRole('radio')[o]!;
const dialog = () => screen.queryByRole('dialog', { name: 'Your placement' });

async function answer(picks: readonly number[]): Promise<void> {
  for (const [q, o] of picks.entries()) await userEvent.click(option(q, o));
}

/** Waits for the dialog, presses its button and waits for it to go. */
async function keep(button = 'Keep Heel'): Promise<void> {
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: button }));
  await waitFor(() => expect(dialog()).toBeNull(), WAIT);
}

interface Left { readonly name?: boolean; readonly question?: boolean; readonly waiver?: boolean; readonly age?: boolean; readonly conduct?: boolean }

/** Fills the form in, leaving out what `left` names. */
async function fill(left: Left = {}, name = 'Gloomba'): Promise<void> {
  await userEvent.type(email(), EMAIL);
  if (!left.name) await userEvent.type(nameField(), name);
  await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
  await answer(left.question ? HEEL.slice(0, 3) : HEEL);
  if (!left.question) await keep();
  if (!left.waiver) await userEvent.click(waiver());
  if (!left.age) await userEvent.click(age());
  if (!left.conduct) await userEvent.click(conduct());
}

async function alerts(part: RegExp): Promise<void> {
  await waitFor(() => {
    const said = screen.queryAllByRole('alert').map(words);
    expect(said.some((w) => part.test(w)), `alerts: ${said.join(' | ')}`).toBe(true);
  }, SENT);
}

/** Submits the filled form and waits for the code's step. */
async function sent(): Promise<void> {
  await userEvent.click(submit());
  await screen.findByRole('textbox', { name: 'Code from the email' }, SENT);
}

test('1. the form asks for what it asks, and nothing else', async () => {
  const { fake } = await world();
  await open(fake);
  expect(screen.getByRole('heading', { level: 1, name: 'Register' })).toBeInTheDocument();
  expect(page()).toContain('Step 1 of 2: your application');
  expect(page()).toContain(LEDE);
  for (const section of [/GENERAL INFORMATION/iu, /CLASS PLACEMENT ANALYSIS/iu, /PERSONAL AUTONOMY WAIVER/iu]) {
    expect(screen.getByRole('heading', { name: section })).toBeInTheDocument();
  }
  expect(email()).toBeInTheDocument();
  expect(nameField()).toBeInTheDocument();
  for (const question of QUESTIONS) expect(within(group(question)).getAllByRole('radio')).toHaveLength(4);
  expect(waiver()).not.toBeChecked();
  expect(age()).not.toBeChecked();
  expect(conduct()).not.toBeChecked();
  expect(submit()).toBeInTheDocument();
  expect(document.querySelector('textarea')).toBeNull();
  expect(page()).not.toMatch(/nothing legally binding/iu);
}, LIMIT);

test('2. with three of the four answered, the placement row waits', async () => {
  const { fake } = await world();
  await open(fake);
  await answer(HEEL.slice(0, 3));
  await settle(1_000);
  expect(screen.queryAllByRole('status').map(words).some((w) => w.includes('Awaiting your answers.'))).toBe(true);
  expect(screen.queryByRole('button', { name: 'Review placement' })).toBeNull();
  expect(dialog()).toBeNull();
}, LIMIT);

test('3. at the fourth answer the analysis runs and the placement opens by itself', async () => {
  const { fake } = await world();
  await open(fake);
  await answer(HEEL.slice(0, 3));
  const seen: string[] = [];
  const read = () => {
    for (const el of Array.from(document.querySelectorAll('[role="status"], output'))) {
      for (const line of LINES) if (words(el).includes(line) && !seen.includes(line)) seen.push(line);
    }
  };
  const observer = new MutationObserver(read);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await userEvent.click(option(3, HEEL[3]));
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, { timeout: 3_000 });
  read();
  observer.disconnect();
  expect(seen).toEqual(LINES);
  expect(words(box)).toContain('Your answers place your main character as a Heel. Keep this class, or appeal by choosing another.');
  expect(words(box)).toContain('No other player can see your class unless you reveal it. Your character can Turn to another class later.');
  await userEvent.click(within(box).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(dialog()).toBeNull(), WAIT);
  expect(page()).toMatch(/Placed:\s*Heel/u);
  expect(page()).toMatch(/Your class:\s*Heel/u);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Review placement' })).toHaveFocus(), WAIT);
}, LIMIT);

test('4. an appealed class stays when the answers change', async () => {
  const { fake } = await world();
  await open(fake);
  await answer(HEEL);
  await keep();
  await userEvent.click(screen.getByRole('button', { name: 'Review placement' }));
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('radio', { name: /Jabroni/u }));
  await userEvent.click(within(box).getByRole('button', { name: 'Choose Jabroni' }));
  await waitFor(() => expect(dialog()).toBeNull(), WAIT);
  expect(page()).toMatch(/Placed:\s*Heel/u);
  expect(page()).toMatch(/Your class:\s*Jabroni/u);
  let ran = false;
  let opened = false;
  const observer = new MutationObserver(() => {
    if (Array.from(document.querySelectorAll('[role="status"], output')).some((el) => LINES.slice(0, 3).some((line) => words(el).includes(line)))) ran = true;
    if (dialog() !== null) opened = true;
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await answer(FACE);
  await waitFor(() => expect(page()).toMatch(/Placed:\s*Face/u), WAIT);
  await settle(1_500);
  observer.disconnect();
  expect(ran, 'the analysis ran again').toBe(true);
  expect(opened, 'the dialog opened by itself').toBe(false);
  expect(page()).toMatch(/Your class:\s*Jabroni/u);
}, LIMIT);

test('5. with no appeal, a changed placement changes the class with it', async () => {
  const { fake } = await world();
  await open(fake);
  await answer(HEEL);
  await keep();
  await answer(FACE);
  await waitFor(() => {
    expect(page()).toMatch(/Placed:\s*Face/u);
    expect(page()).toMatch(/Your class:\s*Face/u);
  }, { timeout: 2_000 });
}, LIMIT);

describe('6. what stops it', () => {
  const MISSING: readonly (readonly [string, Left])[] = [
    ['Enter a name for your main character.', { name: true }],
    ['Answer the four placement questions.', { question: true }],
    ['Check the waiver.', { waiver: true }],
    ['Check the box to say you are 18 or older.', { age: true }],
    ['Check the box to agree to the code of conduct.', { conduct: true }],
  ];
  for (const [message, left] of MISSING) {
    test(`6. with one thing missing it says "${message}" and calls nothing`, async () => {
      const { fake } = await world();
      const asked = vi.spyOn(fake, 'requestCode');
      await open(fake);
      await fill(left);
      await userEvent.click(submit());
      await alerts(new RegExp(message.replaceAll('.', '\\.'), 'u'));
      await settle();
      expect(asked).not.toHaveBeenCalled();
    }, LIMIT);
  }
});

test('7. what is sent is the address, the version and the character, and no answer', async () => {
  const { fake } = await world();
  const asked = vi.spyOn(fake, 'requestCode');
  await open(fake);
  await fill();
  await sent();
  expect(asked).toHaveBeenCalledTimes(1);
  const args = asked.mock.calls[0]!;
  expect(args[0]).toBe(EMAIL);
  expect(args[3]).toBe(instanceUi.conduct.version);
  expect(args[5]).toEqual({ name: 'Gloomba', class: 'heel', pronouns: HE });
  expect(JSON.stringify(args)).not.toMatch(/opinion you disagree|big debate|sprite sheet|grave error|Full throttle|Taking heat|Bitter honesty|formal appeal/iu);
  expect(page()).toContain('Step 2 of 2: your code');
  expect(page()).toContain(RECEIVED);
}, LIMIT);

test('8. the code entered, the character is there', async () => {
  const { fake } = await world();
  await open(fake);
  await fill();
  await sent();
  await userEvent.type(screen.getByRole('textbox', { name: 'Code from the email' }), `${TEST_CODE}{Enter}`);
  await waitFor(async () => expect((await fake.session()).account).not.toBeNull(), SENT);
  await waitFor(async () => expect((await fake.myCharacters()).map((c) => [c.name, c.class])).toEqual([['Gloomba', 'heel']]), WAIT);
}, LIMIT);

test('9. a taken name is said, and the form stands', async () => {
  const { fake } = await world();
  await open(fake);
  await fill({}, 'Spritey');
  await userEvent.click(submit());
  await alerts(/that name is taken/iu);
  expect(screen.queryByRole('textbox', { name: 'Code from the email' })).toBeNull();
  expect(email()).toHaveValue(EMAIL);
  expect(nameField()).toHaveValue('Spritey');
  expect(screen.getByRole('checkbox', { name: 'he/him' })).toBeChecked();
  for (const [q, o] of HEEL.entries()) expect(option(q, o)).toBeChecked();
  expect(waiver()).toBeChecked();
  expect(age()).toBeChecked();
  expect(conduct()).toBeChecked();
}, LIMIT);

test('10. an invite from the address fills the field and is sent', async () => {
  const { fake, invite } = await world('invite');
  const asked = vi.spyOn(fake, 'requestCode');
  await open(fake, `?invite=${encodeURIComponent(invite)}`);
  expect(screen.getByRole('textbox', { name: /invite/iu })).toHaveValue(invite);
  await fill();
  await sent();
  expect(asked).toHaveBeenCalledTimes(1);
  expect(asked.mock.calls[0]![1]).toBe(invite);
}, LIMIT);

test('10. a bad invite is said, and the form stands', async () => {
  const { fake } = await world('invite');
  await open(fake, '?invite=no-such-invite');
  await fill();
  await userEvent.click(submit());
  await alerts(/that invite opens nothing/iu);
  expect(screen.queryByRole('textbox', { name: 'Code from the email' })).toBeNull();
  expect(nameField()).toHaveValue('Gloomba');
}, LIMIT);

test('11. closed, the page says so and takes no application', async () => {
  const { fake } = await world('closed');
  window.history.pushState(null, '', '/register');
  render(<App api={fake} />);
  await waitFor(() => expect(page()).toContain('Registration is closed right now.'), WAIT);
  expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull();
}, LIMIT);

test('12. the hidden field is out of reach, and what it holds is sent', async () => {
  const { fake } = await world();
  const asked = vi.spyOn(fake, 'requestCode');
  await open(fake);
  const pots = document.querySelectorAll<HTMLInputElement>('input[name="kb_xq7"]');
  expect(pots).toHaveLength(1);
  const pot = pots[0]!;
  expect(pot.tabIndex).toBe(-1);
  expect(pot.closest('[aria-hidden="true"]')).not.toBeNull();
  await fill();
  fireEvent.change(pot, { target: { value: 'https://bot.example.test' } });
  await userEvent.click(submit());
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1), SENT);
  expect(asked.mock.calls[0]![4]?.website).toBe('https://bot.example.test');
}, LIMIT);
