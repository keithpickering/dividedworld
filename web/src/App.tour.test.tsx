/**
 * The whole path from the welcome to the HUD tour, with no reload and no change of session (#3019): the tips are read when the board is
 * drawn, and what the account has seen since the page loaded is theirs too, never what boot read.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pagePreferences } from '../../engine/ui/account/pagePreferences.ts';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import type { Answer, Preferences } from '../../engine/ui/data/api.ts';
import { PRONOUN_PRESETS } from '../../engine/rules/pronouns.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const WAIT = { timeout: 5_000 };
const LIMIT = 40_000;
const EMAIL = 'gloomba@example.test';
const titles = (['tour-plate', 'tour-orbs', 'tour-hand'] as const).map((k) => instanceUi.onboarding.tips[k]!.title);

beforeEach(() => { localStorage.clear(); pagePreferences.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

/** An application for Gloomba asked for and its code used; `taken` seeds the name to another player between the two. */
async function world(taken: boolean): Promise<{ fake: Fake; demo: ReturnType<typeof seedDemo> }> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  const demo = seedDemo(fake);
  await fake.signOut();
  const asked = await fake.requestCode(EMAIL, null, null, instanceUi.conduct.version, { shownFor: 60_000, website: '' }, { name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he });
  if (!asked.ok) throw new Error(asked.error);
  if (taken) fake.seed.character(fake.seed.account('rival'), 'Gloomba', 'face');
  const verified = await fake.verifyCode(EMAIL, TEST_CODE);
  if (!verified.ok) throw new Error(verified.error);
  return { fake, demo };
}
const applied = async (taken: boolean): Promise<Fake> => (await world(taken)).fake;
const settle = (ms = 500) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const step = (n: number) => screen.findByRole('dialog', { name: titles[n]! }, WAIT);
const backToBoard = async () => userEvent.click(within(await screen.findByRole('navigation', { name: 'Menu' }, WAIT)).getByRole('link', { name: /Back to the board/u }));
async function walk() {
  for (let n = 0; n < titles.length; n += 1) await userEvent.click(within(await step(n)).getByRole('button', { name: 'Got it' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
}

test('with a character: Go to the board starts the tour, and once walked it does not come back from the glass', async () => {
  const fake = await applied(false);
  /* With motion off the board goes as the glass opens, as it goes in a browser once its exit has played: the tips are read again on the way back. */
  await fake.setPreferences({ motion: 'reduce' });
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('link', { name: 'Go to the board' }, WAIT));
  await waitFor(() => expect(window.location.pathname).toBe('/'), WAIT);
  await walk();
  await act(async () => { window.history.pushState(null, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await backToBoard();
  await waitFor(() => expect(window.location.pathname).toBe('/'), WAIT);
  await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
}, LIMIT);

test.each([['Got it', 1], ['Skip all tips', null]] as const)('%s, pressed with no answer from the account yet, holds when the board is drawn again', async (press, next) => {
  const fake = await applied(false);
  await fake.setPreferences({ motion: 'reduce' });
  const never = () => new Promise<Answer<Preferences>>(() => {});
  vi.spyOn(fake, 'seeTip').mockImplementation(never);
  vi.spyOn(fake, 'skipTips').mockImplementation(never);
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('link', { name: 'Go to the board' }, WAIT));
  await userEvent.click(within(await step(0)).getByRole('button', { name: press }));
  await act(async () => { window.history.pushState(null, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await backToBoard();
  await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  if (next !== null) await step(next);
  else await settle();
  expect(screen.queryByRole('dialog', { name: titles[0]! })).toBeNull();
  if (next === null) expect(screen.queryByRole('dialog')).toBeNull();
}, LIMIT);

test('another account signed in under an open board is given its own tour, not the last account\'s seen tips', async () => {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  const demo = seedDemo(fake);
  const fresh = fake.seed.account('fresh');
  fake.signInAs(fresh);
  const made = await fake.createCharacter('Gloomba', 'heel');
  if (!made.ok) throw new Error(made.error);
  await fake.seeWelcome();
  await fake.setPreferences({ motion: 'reduce' });
  fake.signInAs(demo.me);
  await fake.setPreferences({ motion: 'reduce' });
  await fake.seeWelcome();
  await fake.skipTips();
  render(<App api={fake} />);
  await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => { fake.signInAs(fresh); });
  expect(await step(0)).toBeInTheDocument();
  await settle();
  await act(async () => { window.history.pushState(null, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await backToBoard();
  await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  expect(await step(0)).toBeInTheDocument();
}, LIMIT);

test('sent from a thread: Go to the board opens that thread, where the welcome\'s own Back to the board goes, and the tour starts there (#3020)', async () => {
  const { fake, demo } = await world(false);
  window.history.pushState(null, '', `/t/${demo.thread}?page=1`);
  render(<App api={fake} />);
  const go = await screen.findByRole('link', { name: 'Go to the board' }, WAIT);
  expect(window.location.pathname).toBe('/welcome');
  expect(go).toHaveAttribute('href', `/t/${demo.thread}?page=1`);
  expect(screen.getByRole('link', { name: /Back to the board/u })).toHaveAttribute('href', `/t/${demo.thread}?page=1`);
  await userEvent.click(go);
  await waitFor(() => expect(window.location.pathname).toBe(`/t/${demo.thread}`), WAIT);
  expect(await step(0)).toBeInTheDocument();
}, LIMIT);

test('with none, its name taken: another name, a character made, and the board starts the tour', async () => {
  const fake = await applied(true);
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('link', { name: 'Choose another name' }, WAIT));
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }, WAIT), 'Gloomier');
  await userEvent.click(screen.getByRole('button', { name: 'Make the character' }));
  await waitFor(() => expect(window.location.pathname).toBe('/characters'), WAIT);
  await backToBoard();
  expect(await step(0)).toBeInTheDocument();
}, LIMIT);

test('the board opened before the account has answered that the welcome is seen: the tour starts when it does', async () => {
  const fake = await applied(false);
  const see = fake.seeWelcome.bind(fake);
  let answer!: () => void;
  vi.spyOn(fake, 'seeWelcome').mockImplementation(() => new Promise<Answer<Preferences>>((r) => { answer = () => { void see().then(r); }; }));
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('link', { name: 'Go to the board' }, WAIT));
  await screen.findByRole('region', { name: 'Game HUD' }, WAIT);
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => { answer(); });
  expect(await step(0)).toBeInTheDocument();
}, LIMIT);
