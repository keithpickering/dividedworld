/**
 * Acceptance for Task 1 of docs/plans/2027-01-02-door-trap-and-email-limit-plan.md: the screens (cases 6 to 9).
 * `<App api={fake} />` over the demo world, signed out, registration open. An application is filled in with an email, a name, he/him, the
 * second option of each class question (which places Heel), the waiver and both boxes.
 *
 * Not decided by the Spec, so not asserted: how either form is laid out or styled, the controls the application does show, and fields
 * outside the page's form.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const WAIT = { timeout: 3_000 };
/** A submit waits out the door's least time on the page before it goes. */
const SENT = { timeout: 8_000 };
const LIMIT = 30_000;
const EMAIL = 'fighter@example.test';
const QUESTIONS = [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu] as const;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

async function world(): Promise<Fake> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  seedDemo(fake);
  await fake.signOut();
  return fake;
}

async function signInForm(fake: Fake): Promise<HTMLElement> {
  window.history.pushState(null, '', '/sign-in');
  render(<App api={fake} />);
  return screen.findByRole('form', { name: 'Sign in' }, WAIT);
}

async function applicationForm(fake: Fake): Promise<HTMLElement> {
  window.history.pushState(null, '', '/register');
  render(<App api={fake} />);
  await screen.findByRole('button', { name: 'Submit application' }, WAIT);
  return screen.getByRole('form', { name: 'Application form' });
}

async function fill(): Promise<void> {
  await userEvent.type(screen.getByRole('textbox', { name: /Desired Login Email/u }), EMAIL);
  await userEvent.type(screen.getByRole('textbox', { name: /Main Character Name/u }), 'Gloomba');
  await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
  for (const question of QUESTIONS) {
    const group = screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });
    await userEvent.click(within(group).getAllByRole('radio')[1]!);
  }
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your placement' })).toBeNull(), WAIT);
  await userEvent.click(screen.getByRole('checkbox', { name: /I hereby certify/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /I am 18 or older/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /code of conduct/iu }));
}

test('6. Sign in has one field, the email address', async () => {
  const form = await signInForm(await world());
  const inputs = form.querySelectorAll('input');
  expect(inputs).toHaveLength(1);
  expect(inputs[0]).toBe(within(form).getByRole('textbox', { name: 'Email address' }));
}, LIMIT);

test('7. the application has nothing hidden', async () => {
  const form = await applicationForm(await world());
  const fields = Array.from(form.querySelectorAll<HTMLInputElement>('input, textarea, select'));
  expect(fields.length).toBeGreaterThan(0);
  expect(fields.filter((f) => f.closest('[aria-hidden="true"]') !== null).map((f) => f.outerHTML)).toEqual([]);
  expect(fields.filter((f) => f.getAttribute('name') === 'kb_xq7').map((f) => f.outerHTML)).toEqual([]);
}, LIMIT);

test('8. a sign-in\'s request carries the time on the page alone', async () => {
  const fake = await world();
  const asked = vi.spyOn(fake, 'requestCode');
  await signInForm(fake);
  await userEvent.type(screen.getByRole('textbox', { name: 'Email address' }), EMAIL);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1), SENT);
  const door = asked.mock.calls[0]![4]!;
  expect(Object.keys(door)).toEqual(['shownFor']);
  expect(Number.isInteger(door.shownFor)).toBe(true);
  expect(door.shownFor).toBeGreaterThanOrEqual(0);
  expect(fake.lastDoor).toEqual(door);
}, LIMIT);

test('9. an application\'s request carries the time on the page alone', async () => {
  const fake = await world();
  const asked = vi.spyOn(fake, 'requestCode');
  await applicationForm(fake);
  await fill();
  await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1), SENT);
  const door = asked.mock.calls[0]![4]!;
  expect(Object.keys(door)).toEqual(['shownFor']);
  expect(Number.isInteger(door.shownFor)).toBe(true);
  expect(door.shownFor).toBeGreaterThanOrEqual(2_000);
  expect(fake.lastDoor).toEqual(door);
}, LIMIT);
