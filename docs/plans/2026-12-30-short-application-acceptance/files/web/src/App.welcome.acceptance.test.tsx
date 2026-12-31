/**
 * Acceptance for Task 5 of docs/plans/2026-12-30-short-application-plan.md: everyone who registers sees the welcome.
 * `<App api={fake} />` over the demo world. "A newcomer" is a seeded account with no character; "with a character" is a newcomer for
 * whom `fake.createCharacter` was called, signed in, before the render.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instanceUiProblems } from '../../engine/ui/tips/problems.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { instanceUi } from '../../instances/divided-world/ui/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const EMAIL = 'newcomer@example.test';
const WAIT = { timeout: 3_000 };
const LIMIT = 30_000;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');
const at = () => window.location.pathname;

function world(): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings: fallbackSettings });
  return { fake, demo: seedDemo(fake) };
}

/** A newcomer, signed in; with a character where asked. */
async function newcomer(character: boolean): Promise<{ fake: Fake; account: string }> {
  const { fake } = world();
  const account = fake.seed.account('newcomer', { email: EMAIL });
  fake.signInAs(account);
  if (character) {
    const made = await fake.createCharacter('Gloomba', 'heel');
    if (!made.ok) throw new Error(made.error);
  }
  return { fake, account };
}

function draw(fake: Fake, path: string): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** The welcome page, drawn and read. */
async function welcome(fake: Fake): Promise<HTMLElement> {
  draw(fake, '/welcome');
  await screen.findByRole('heading', { name: 'Before you start' }, WAIT);
  return screen.getByRole('complementary', { name: 'What happens next' });
}

test('1. a newcomer with a character is sent from the board to the welcome', async () => {
  const { fake } = await newcomer(true);
  draw(fake, '/');
  await waitFor(() => expect(at()).toBe('/welcome'), WAIT);
}, LIMIT);

test('2. signing in lands on the welcome, never on the Index', async () => {
  const { fake } = await newcomer(true);
  await fake.signOut();
  draw(fake, '/sign-in');
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), EMAIL);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, { timeout: 8_000 }), TEST_CODE);
  let index = false;
  const read = () => { if (Array.from(document.querySelectorAll('h1')).some((h) => h.textContent?.trim() === 'Index')) index = true; };
  const observer = new MutationObserver(read);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(at()).toBe('/welcome'), WAIT);
  await settle();
  read();
  observer.disconnect();
  expect(at()).toBe('/welcome');
  expect(index, 'the Index heading was in the document').toBe(false);
}, LIMIT);

test('3. the welcome shows once [holds]', async () => {
  const { fake } = await newcomer(true);
  const seen = await fake.seeWelcome();
  expect(seen.ok).toBe(true);
  draw(fake, '/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT)).toBeInTheDocument();
  await settle(500);
  expect(at()).toBe('/');
}, LIMIT);

test('4. a player from before stays on the board [holds]', async () => {
  const { fake } = world();
  draw(fake, '/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT)).toBeInTheDocument();
  await settle(500);
  expect(at()).toBe('/');
}, LIMIT);

test('5. with a character, the page leads to the board and says the character is made', async () => {
  const { fake } = await newcomer(true);
  const side = await welcome(fake);
  const go = await screen.findByRole('link', { name: 'Go to the board' }, WAIT);
  expect(go).toHaveAttribute('href', '/');
  expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
  expect(words(side)).toMatch(/You['’]re in\. One letter, a few settings, then the board\./u);
  expect(words(side)).toContain('Your main character');
  expect(words(side)).toContain('Made from your application, and ready to post.');
}, LIMIT);

test('6. with no character, the page leads to New character [holds]', async () => {
  const { fake } = await newcomer(false);
  await welcome(fake);
  const make = screen.getByRole('link', { name: 'Make your first character' });
  expect(make).toHaveAttribute('href', '/characters/new');
  await userEvent.click(make);
  await waitFor(() => expect(at()).toBe('/characters/new'), WAIT);
}, LIMIT);

test('7. the welcome has the picture, named by its alt text', async () => {
  const { fake } = await newcomer(false);
  await welcome(fake);
  const alt = instanceUi.guide.asides!['gabe-beach']!.alt;
  await waitFor(() => expect(screen.queryAllByRole('img', { name: alt })).toHaveLength(1), WAIT);
}, LIMIT);

test('8. the byline is gone', async () => {
  const { fake } = await newcomer(false);
  await welcome(fake);
  await settle();
  expect(words(document.body)).not.toContain('Made this. Sorry.');
}, LIMIT);

const problemsFor = (name: string) => instanceUiProblems(
  { ...instanceUi, onboarding: { ...instanceUi.onboarding, letter: `## Hello.\n\n<!-- kayfabb:aside ${name} -->\n\nWelcome.` } },
  instance,
).filter((p) => /aside/iu.test(p));

test('9. a letter may name an aside the instance holds, and no other', () => {
  expect(problemsFor('gabe-beach')).toEqual([]);
  expect(problemsFor('x')).toContain('the welcome letter names the aside "x", which the instance\'s guide.asides do not have');
});
