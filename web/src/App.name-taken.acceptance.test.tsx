/**
 * Acceptance for Task 6 of docs/plans/2026-12-30-short-application-plan.md: when the name was taken.
 * `<App api={fake} />` over the demo world. "Name taken" is: an application for Gloomba, a Heel, he/him, asked for; another account's
 * character then seeded as Gloomba; then the code verified, before the render.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const EMAIL = 'gloomba@example.test';
const WAIT = { timeout: 3_000 };
const LIMIT = 30_000;
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const TAKEN = 'Gloomba was taken. Choose another name; the rest is filled in from your application.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');
const at = () => window.location.pathname;

async function seeded(): Promise<Fake> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  seedDemo(fake);
  await fake.signOut();
  return fake;
}

async function nameTaken(): Promise<Fake> {
  const fake = await seeded();
  const asked = await fake.requestCode(EMAIL, null, null, instanceUi.conduct.version, { shownFor: 60_000, website: '' }, { name: 'Gloomba', class: 'heel', pronouns: HE });
  if (!asked.ok) throw new Error(asked.error);
  fake.seed.character(fake.seed.account('rival', { email: 'rival@example.test' }), 'Gloomba', 'face');
  const verified = await fake.verifyCode(EMAIL, TEST_CODE);
  if (!verified.ok || !verified.value.account) throw new Error('the account did not open');
  return fake;
}

function draw(fake: Fake, path: string): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

const newName = () => screen.getByRole('textbox', { name: 'Name' });

test('1. the welcome says the name was taken and offers another', async () => {
  const fake = await nameTaken();
  draw(fake, '/');
  await waitFor(() => expect(at()).toBe('/welcome'), WAIT);
  const link = await screen.findByRole('link', { name: 'Choose another name' }, WAIT);
  expect(link).toHaveAttribute('href', '/characters/new');
  const side = screen.getByRole('complementary', { name: 'What happens next' });
  expect(words(side)).toContain('Your main character');
  expect(words(side)).toContain('Its name was taken. Choose another, and it can post.');
  const main = screen.getByRole('main');
  expect(within(main).queryByRole('link', { name: 'Go to the board' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
}, LIMIT);

test('2. New character is filled in from the application, but for the name', async () => {
  const fake = await nameTaken();
  draw(fake, '/characters/new');
  await waitFor(() => expect(words(document.body)).toContain(TAKEN), WAIT);
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Heel' })).toBeChecked(), WAIT);
  expect(screen.getByRole('checkbox', { name: 'he/him' })).toBeChecked();
  expect(newName()).toHaveValue('');
}, LIMIT);

test('3. another name made, the application is over', async () => {
  const fake = await nameTaken();
  expect(await fake.myApplication()).toEqual({ name: 'Gloomba', class: 'heel', pronouns: HE });
  draw(fake, '/characters/new');
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Heel' })).toBeChecked(), WAIT);
  await userEvent.type(newName(), 'Gloomier');
  await userEvent.click(screen.getByRole('button', { name: 'Make the character' }));
  await waitFor(async () => expect((await fake.myCharacters()).map((c) => [c.name, c.class])).toEqual([['Gloomier', 'heel']]), WAIT);
  expect(await fake.myApplication()).toBeNull();
}, LIMIT);

test('4. a newcomer who never applied sees no such line [holds]', async () => {
  const fake = await seeded();
  fake.signInAs(fake.seed.account('newcomer', { email: 'newcomer@example.test' }));
  draw(fake, '/welcome');
  expect(await screen.findByRole('link', { name: 'Make your first character' }, WAIT)).toBeInTheDocument();
  await settle(500);
  expect(screen.queryByRole('link', { name: 'Choose another name' })).toBeNull();
  expect(words(document.body)).not.toMatch(/name was taken|was taken\. Choose/u);
  await userEvent.click(screen.getByRole('link', { name: 'Make your first character' }));
  await screen.findByRole('textbox', { name: 'Name' }, WAIT);
  await settle(500);
  expect(words(document.body)).not.toMatch(/name was taken|was taken\. Choose/u);
}, LIMIT);
