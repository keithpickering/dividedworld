/**
 * Acceptance for Task 7 of docs/plans/2026-12-30-short-application-plan.md, cases 3 to 5: the application lights.
 * `<App api={fake} />` over the demo world, signed out.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const DEMO = 'demo-player@example.test';
const WAIT = { timeout: 3_000 };
const SENT = { timeout: 8_000 };
const LIMIT = 30_000;
const SAID = 'If this address has an account, a code is on its way. If not, the email says how to apply.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ');
const page = () => words(document.body);

async function signedOut(mode: 'open' | 'closed' = 'open'): Promise<{ fake: Fake; demo: Demo }> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: mode } });
  const demo = seedDemo(fake);
  await fake.signOut();
  return { fake, demo };
}

function draw(fake: Fake, path: string): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** Asks for a code on /sign-in and waits for the line the page answers with. */
async function ask(fake: Fake, email: string): Promise<void> {
  draw(fake, '/sign-in');
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), email);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await screen.findByLabelText('Code from the email', {}, SENT);
  expect(page()).toContain(SAID);
}

/** Closes the page and what the browser kept of it. */
function leave(): void {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
}

test('3. Sign in says the same of every address and makes no account', async () => {
  const { fake, demo } = await signedOut();
  await ask(fake, 'nobody@example.test');
  leave();
  const refused = await fake.verifyCode('nobody@example.test', TEST_CODE);
  expect(refused.ok).toBe(false);
  expect(await fake.session()).toMatchObject({ signedIn: false, account: null });
  await ask(fake, DEMO);
  leave();
  const taken = await fake.verifyCode(DEMO, TEST_CODE);
  expect(taken.ok).toBe(true);
  expect((await fake.session()).account).toBe(demo.me);
}, LIMIT);

test('4. closed, Sign in says so and asks for no email to be left', async () => {
  const { fake } = await signedOut('closed');
  draw(fake, '/sign-in');
  await screen.findByRole('button', { name: 'Send a code' }, WAIT);
  expect(page()).toContain('Registration is closed right now.');
  expect(page()).not.toMatch(/leave your email/iu);
}, LIMIT);

test('5. the whole way in: the form, the code, the welcome, the board', async () => {
  const { fake } = await signedOut();
  draw(fake, '/register');
  await userEvent.type(await screen.findByRole('textbox', { name: /Desired Login Email/u }, WAIT), 'fighter@example.test');
  await userEvent.type(screen.getByRole('textbox', { name: /Main Character Name/u }), 'Gloomba');
  await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
  for (const question of [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu]) {
    const group = screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });
    await userEvent.click(within(group).getAllByRole('radio')[1]!);
  }
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your placement' })).toBeNull(), WAIT);
  await userEvent.click(screen.getByRole('checkbox', { name: /I hereby certify/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /I am 18 or older/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /code of conduct/iu }));
  await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  await userEvent.type(await screen.findByRole('textbox', { name: 'Code from the email' }, SENT), `${TEST_CODE}{Enter}`);
  await waitFor(() => expect(window.location.pathname).toBe('/welcome'), SENT);
  await waitFor(() => expect(page()).toMatch(/select a Board theme and your preferred settings, and then you['’]ll be ready to post\./u), WAIT);
  await userEvent.click(await screen.findByRole('link', { name: 'Go to the board' }, WAIT));
  await waitFor(() => expect(window.location.pathname).toBe('/'), WAIT);
  expect(await screen.findByRole('heading', { level: 1, name: 'Index', hidden: true }, WAIT)).toBeInTheDocument();
  await settle();
  await waitFor(() => expect(words(screen.getByRole('region', { name: 'Game HUD', hidden: true }))).toContain('Gloomba'), WAIT);
}, LIMIT);
