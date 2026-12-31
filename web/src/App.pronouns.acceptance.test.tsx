/**
 * Acceptance for Task 3 of docs/plans/2026-12-30-multiple-pronouns-plan.md: the pronoun picker on New character, Edit profile and the
 * application, and the profile page. `<App api={fake} />` over the demo world.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PRONOUN_PRESETS, type PronounForms, type PronounSet } from '../../engine/rules/pronouns.ts';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const WAIT = { timeout: 3_000 };
/** A submit waits out the door's least time on the page before it goes. */
const SENT = { timeout: 8_000 };
const LIMIT = 30_000;
const { they: THEY, she: SHE, he: HE } = PRONOUN_PRESETS;
const XE: PronounForms = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
const BOXES = ['it/its', 'they/them', 'she/her', 'he/him', 'Custom…'];
const NONE = 'Check at least one.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

/** The page's text, with whitespace collapsed and straight apostrophes. */
const page = () => (document.body.textContent ?? '').replace(/\s+/gu, ' ').replace(/’/gu, "'");
const boxes = (label = 'Pronouns') => within(screen.getByRole('group', { name: label }));
const box = (name: string, label?: string) => boxes(label).getByRole('checkbox', { name });
/** The boxes' own labels, in the page's order. */
const order = (label?: string) => boxes(label).getAllByRole('checkbox').map((el) => (el as HTMLInputElement).labels?.[0]?.textContent?.trim());
const row = () => screen.queryByRole('radiogroup', { name: 'Which comes first?' }) ?? screen.queryByRole('group', { name: 'Which comes first?' });
const rowRadio = (name: string) => within(row()!).getByRole('radio', { name });
const button = (name: string) => screen.getByRole('button', { name });
/** A set with its list of others always present, so that no list and an empty one read alike. */
const whole = (set: PronounSet | undefined) => set && { ...set, also: set.also ?? [] };

function world() {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  return { fake, demo: seedDemo(fake) };
}

const pronounsOf = async (fake: Fake, name: string) => whole((await fake.myCharacters()).find((c) => c.name === name)?.pronouns);

function at(path: string, fake: Fake): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** Draws New character, signed in, with a name and a class chosen. */
async function newCharacter(): Promise<Fake> {
  const { fake } = world();
  at('/characters/new', fake);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }, WAIT), 'Gloomba');
  await userEvent.click(within(screen.getByRole('group', { name: 'Class' })).getAllByRole('radio')[0]!);
  return fake;
}

async function made(fake: Fake, expected: PronounSet): Promise<void> {
  await userEvent.click(button('Make the character'));
  await waitFor(async () => expect(await pronounsOf(fake, 'Gloomba')).toEqual(whole(expected)), WAIT);
}

test('1. New character opens with none checked', async () => {
  const { fake } = world();
  at('/characters/new', fake);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }, WAIT), 'Gloomba');
  await userEvent.click(within(screen.getByRole('group', { name: 'Class' })).getAllByRole('radio')[0]!);
  expect(order()).toEqual(BOXES);
  for (const name of BOXES) expect(box(name)).not.toBeChecked();
  expect(row()).toBeNull();
  expect(page()).toContain(NONE);
  expect(button('Make the character')).toBeDisabled();
  await userEvent.click(box('she/her'));
  expect(button('Make the character')).toBeEnabled();
}, LIMIT);

test('2. one set', async () => {
  const fake = await newCharacter();
  await userEvent.click(box('she/her'));
  expect(row()).toBeNull();
  await made(fake, SHE);
}, LIMIT);

test('3. two sets, in the order checked', async () => {
  const fake = await newCharacter();
  await userEvent.click(box('she/her'));
  await userEvent.click(box('they/them'));
  expect(within(row()!).getAllByRole('radio')).toHaveLength(2);
  expect(rowRadio('she/her')).toBeChecked();
  expect(rowRadio('they/them')).not.toBeChecked();
  expect(page()).toContain('profile says she/they');
  await made(fake, { ...SHE, also: [THEY] });
}, LIMIT);

test('4. which comes first', async () => {
  const fake = await newCharacter();
  await userEvent.click(box('she/her'));
  await userEvent.click(box('they/them'));
  await userEvent.click(rowRadio('they/them'));
  expect(page()).toContain('profile says they/she');
  for (const name of BOXES) {
    if (name === 'she/her' || name === 'they/them') expect(box(name)).toBeChecked();
    else expect(box(name)).not.toBeChecked();
  }
  await made(fake, { ...THEY, also: [SHE] });
}, LIMIT);

test('5. none again', async () => {
  await newCharacter();
  await userEvent.click(box('she/her'));
  expect(page()).not.toContain(NONE);
  await userEvent.click(box('she/her'));
  expect(page()).toContain(NONE);
  expect(button('Make the character')).toBeDisabled();
}, LIMIT);

test('6. Custom… beside a preset', async () => {
  const fake = await newCharacter();
  await userEvent.click(box('they/them'));
  await userEvent.click(box('Custom…'));
  const field = (name: string) => screen.getByRole('textbox', { name });
  const forms = [['Subject', XE.subject], ['Object', XE.object], ['Possessive adjective', XE.determiner], ['Possessive', XE.possessive], ['Reflexive', XE.reflexive]] as const;
  for (const [name] of forms) expect(field(name)).toHaveValue('');
  expect(page()).toContain('Fill in all five words.');
  expect(button('Make the character')).toBeDisabled();
  for (const [name, form] of forms) await userEvent.type(field(name), form);
  await userEvent.click(screen.getByRole('radio', { name: 'Verbs like it is' }));
  expect(page()).toContain('profile says they/xe');
  await made(fake, { ...THEY, also: [XE] });
}, LIMIT);

test('7. Edit profile', async () => {
  const { fake, demo } = world();
  const id = fake.seed.character(demo.me, 'Gloomba', 'face', { pronouns: { ...SHE, also: [THEY] } });
  at('/characters/edit', fake);
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Character' }, WAIT), id);
  await screen.findByRole('heading', { name: 'Edit Gloomba' }, WAIT);
  expect(box('she/her')).toBeChecked();
  expect(box('they/them')).toBeChecked();
  expect(box('he/him')).not.toBeChecked();
  expect(rowRadio('she/her')).toBeChecked();
  await userEvent.click(box('he/him'));
  await userEvent.click(button('Save the profile'));
  await waitFor(async () => expect(await pronounsOf(fake, 'Gloomba')).toEqual({ ...SHE, also: [THEY, HE] }), WAIT);
  await userEvent.click(box('they/them'));
  await userEvent.click(box('he/him'));
  await userEvent.click(button('Save the profile'));
  await waitFor(async () => expect(await pronounsOf(fake, 'Gloomba')).toEqual(whole(SHE)), WAIT);
}, LIMIT);

test('8. the profile page', async () => {
  const { fake, demo } = world();
  const id = fake.seed.character(demo.me, 'Gloomba', 'face', { pronouns: { ...SHE, also: [THEY] } });
  at(`/c/${id}`, fake);
  await waitFor(() => expect(page()).toContain('she/they'), WAIT);
}, LIMIT);

test('9. the application', async () => {
  const { fake } = world();
  await fake.signOut();
  const asked = vi.spyOn(fake, 'requestCode');
  at('/register', fake);
  const submit = await screen.findByRole('button', { name: 'Submit application' }, WAIT);
  const LABEL = 'Main Character Pronouns';
  expect(order(LABEL)).toEqual(BOXES);
  for (const name of BOXES) expect(box(name, LABEL)).not.toBeChecked();

  await userEvent.type(screen.getByRole('textbox', { name: /Desired Login Email/u }), 'fighter@example.test');
  await userEvent.type(screen.getByRole('textbox', { name: /Main Character Name/u }), 'Gloomba');
  /* The four class questions, by a part of each one's words; the second option of each places Heel. */
  for (const question of [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu]) {
    const options = screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });
    await userEvent.click(within(options).getAllByRole('radio')[1]!);
  }
  const placement = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(placement).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your placement' })).toBeNull(), WAIT);
  for (const name of [/I hereby certify/u, /I am 18 or older/u, /code of conduct/iu]) await userEvent.click(screen.getByRole('checkbox', { name }));

  await userEvent.click(submit);
  await waitFor(() => {
    const said = screen.queryAllByRole('alert').map((el) => (el.textContent ?? '').replace(/\s+/gu, ' '));
    expect(said.some((w) => w.includes('Check at least one set of pronouns.')), `alerts: ${said.join(' | ')}`).toBe(true);
  }, SENT);
  expect(asked).not.toHaveBeenCalled();

  await userEvent.click(box('she/her', LABEL));
  await userEvent.click(box('they/them', LABEL));
  await userEvent.click(submit);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Code from the email' }, SENT), `${TEST_CODE}{Enter}`);
  await waitFor(async () => expect(await pronounsOf(fake, 'Gloomba')).toEqual({ ...SHE, also: [THEY] }), SENT);
}, LIMIT);
